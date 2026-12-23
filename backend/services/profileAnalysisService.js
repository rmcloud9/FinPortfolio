// Profile-based portfolio analysis: turns a user's Investor Profile and investments into an AI analysis.
//
//   profile + investments -> factual metrics (our maths) -> prompt -> geminiService -> validated JSON
//
// This file talks to MongoDB-free data only: the controller loads the documents and passes them in, so the
// whole pipeline can be tested with plain objects. It reuses the Stage 1 geminiService (no second client).
// It never logs prompts or investor data. The AI's answer is returned under `analysis`, and the facts we
// calculated under `facts`, so the AI can never overwrite a calculated number.
import { geminiService as defaultGeminiService } from './geminiService.js'
import { calculatePortfolioMetrics } from '../utils/portfolioMetrics.js'
import { buildAnalysisPrompt, buildHoldingsContext, buildProfileContext, SYSTEM_INSTRUCTION } from '../utils/portfolioAnalysisPrompt.js'
import { AnalysisError, FIELD_DEFINITIONS, validateAnalysisResponse } from '../utils/analysisValidator.js'

// Long JSON answers need room, and thinking models spend part of this budget before writing
export const ANALYSIS_MAX_OUTPUT_TOKENS = 8192

export const ANALYSIS_DISCLAIMER =
  'This analysis is AI-generated educational guidance based only on the information you recorded. It is not financial advice, does not use live market data, and nothing has been bought, sold or changed.'

let gemini = defaultGeminiService

// For tests only: swap in a service that uses a mocked Gemini client. Call with no argument to restore.
export function setGeminiServiceForTests(service = defaultGeminiService) {
  gemini = service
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
// Throws GeminiError (Gemini problems) or AnalysisError (unusable answer).
export async function generateProfileAnalysis({ profile, investments, signal, now = new Date() }) {
  const plainProfile = typeof profile.toObject === 'function' ? profile.toObject() : profile
  const profileContext = buildProfileContext(plainProfile, now)
  const metrics = calculatePortfolioMetrics(investments, now)
  const holdingsContext = buildHoldingsContext(investments, now)

  const result = await gemini.generateText(buildAnalysisPrompt({ profileContext, metrics, holdingsContext }), {
    systemInstruction: SYSTEM_INSTRUCTION,
    maxOutputTokens: ANALYSIS_MAX_OUTPUT_TOKENS,
    extraConfig: { responseMimeType: 'application/json' },
    signal,
  })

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
