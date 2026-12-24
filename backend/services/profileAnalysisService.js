// Profile-based portfolio analysis: turns a user's Investor Profile and investments into an AI analysis.
//
//   profile + investments -> factual metrics (our maths) -> prompt -> AI provider -> validated JSON
//
// The AI provider is Groq (services/groqService.js, the default) or Gemini (services/geminiService.js),
// chosen by AI_PROVIDER in backend/.env. Everything before and after the AI call is identical for both:
// the same metrics, the same prompt context, the same validator and the same response. There is NO automatic
// fallback from one provider to the other, and no retry: one request, one provider, one answer.
//
// This file talks to MongoDB-free data only: the controller loads the documents and passes them in, so the
// whole pipeline can be tested with plain objects. It never logs prompts or investor data. The AI's answer is returned under `analysis`, and the facts we
// calculated under `facts`, so the AI can never overwrite a calculated number.
import { config } from '../config/env.js'
import { geminiService as defaultGeminiService } from './geminiService.js'
import { groqService as defaultGroqService } from './groqService.js'
import { calculatePortfolioMetrics } from '../utils/portfolioMetrics.js'
import { buildAnalysisPrompt, buildHoldingsContext, buildProfileContext, GROQ_SYSTEM_INSTRUCTION, SYSTEM_INSTRUCTION } from '../utils/portfolioAnalysisPrompt.js'
import { buildGroqResponseFormat } from '../utils/portfolioAnalysisSchema.js'
import { AnalysisError, FIELD_DEFINITIONS, validateAnalysisResponse } from '../utils/analysisValidator.js'

// Long JSON answers need room, and thinking models spend part of this budget before writing (Gemini only:
// Groq's limit comes from GROQ_MAX_OUTPUT_TOKENS)
export const ANALYSIS_MAX_OUTPUT_TOKENS = 8192

// A low temperature keeps a financial explanation steady from one run to the next (Groq only)
export const GROQ_ANALYSIS_TEMPERATURE = 0.3

export const ANALYSIS_DISCLAIMER =
  'This analysis is AI-generated educational guidance based only on the information you recorded. It is not financial advice, does not use live market data, and nothing has been bought, sold or changed.'

let gemini = defaultGeminiService
let groq = defaultGroqService
let provider = config.aiProvider

// For tests only: swap in a service that uses a mocked Gemini client. This also selects the Gemini provider
// for as long as the mock is installed. Call with no argument to restore the real service and the configured provider.
export function setGeminiServiceForTests(service = defaultGeminiService) {
  gemini = service
  provider = service === defaultGeminiService ? config.aiProvider : 'gemini'
}

// For tests only: the same for Groq (a service built with a mocked fetch). This selects the Groq provider.
export function setGroqServiceForTests(service = defaultGroqService) {
  groq = service
  provider = service === defaultGroqService ? config.aiProvider : 'groq'
}

// Sends the prompt to the chosen provider. Both resolve to { text, model, truncated, latencyMs, ... } and both
// throw an error with the same codes (GeminiError or GroqError), which the central error handler understands.
function askProvider(prompt, signal) {
  if (provider === 'groq') {
    return groq.generateText(prompt, {
      systemInstruction: GROQ_SYSTEM_INSTRUCTION,
      temperature: GROQ_ANALYSIS_TEMPERATURE,
      responseFormat: buildGroqResponseFormat(), // strict JSON schema: nullable amounts and percentages stay nullable
      signal,
    })
  }
  return gemini.generateText(prompt, {
    systemInstruction: SYSTEM_INSTRUCTION,
    maxOutputTokens: ANALYSIS_MAX_OUTPUT_TOKENS,
    extraConfig: { responseMimeType: 'application/json' },
    signal,
  })
}

// The most the investor holds in each asset class: the larger of the invested amount and the recorded current
// value (so an investment with a missing value can never make the limit too small).
function mostHeldByClass(metrics) {
  const held = {}
  for (const basis of ['byInvestedAmount', 'byCurrentValue']) {
    for (const row of metrics.allocation[basis]?.rows ?? []) held[row.assetClass] = Math.max(held[row.assetClass] ?? 0, row.amount)
  }
  return held
}

// profile: the saved InvestorProfile (document or plain object).  investments: the user's investments.
// Returns { generatedAt, disclaimer, facts: { profile, portfolio }, analysis, definitions, meta }.
// Throws GroqError or GeminiError (provider problems) or AnalysisError (unusable answer).
export async function generateProfileAnalysis({ profile, investments, signal, now = new Date() }) {
  const plainProfile = typeof profile.toObject === 'function' ? profile.toObject() : profile
  const profileContext = buildProfileContext(plainProfile, now)
  const metrics = calculatePortfolioMetrics(investments, now)
  const holdingsContext = buildHoldingsContext(investments, now)

  const result = await askProvider(buildAnalysisPrompt({ profileContext, metrics, holdingsContext }), signal)

  // A cut-off answer is almost always broken JSON. Say so plainly in the log (no content is included).
  if (result.truncated) throw new AnalysisError('the answer was cut off by the output limit')

  const analysis = validateAnalysisResponse(result.text, {
    monthlyCapacity: profileContext.monthlyInvestmentCapacity,
    holdingsByClass: mostHeldByClass(metrics),
  })

  return {
    generatedAt: now.toISOString(),
    disclaimer: ANALYSIS_DISCLAIMER,
    facts: { profile: profileContext, portfolio: metrics }, // calculated by the backend
    analysis, // written by the AI, validated by the backend
    definitions: FIELD_DEFINITIONS, // what the percentages and amounts in `analysis` mean (written by us)
    meta: { model: result.model, latencyMs: result.latencyMs },
  }
}
