// "Based on Your Requirements": answers ONE financial question in two separate Groq requests.
//
//   1. classifyQuestion()              a small request that only decides whether the question is about finance
//   2. generateRequirementsAnalysis()  the full answer, made only for an accepted question
//
// Both use the existing Groq service (services/groqService.js): the same API key, model, timeout and safe
// error handling, and the same rule of exactly ONE attempt per request (no retry, no fallback provider).
// This feature always uses Groq, whatever AI_PROVIDER says: the profile-based analysis is not affected by it.
//
// Nothing here touches MongoDB: the controller loads the documents and passes them in. Nothing is saved, so this
// can never overwrite the saved profile-based analysis. Prompts, questions and answers are never logged.
import { groqService as defaultGroqService } from './groqService.js'
import { calculatePortfolioMetrics } from '../utils/portfolioMetrics.js'
import { buildHoldingsContext, buildProfileContext } from '../utils/portfolioAnalysisPrompt.js'
import { AnalysisError } from '../utils/analysisValidator.js'
import {
  CLASSIFIER_SYSTEM_INSTRUCTION,
  buildClassifierPrompt,
  buildClassifierResponseFormat,
  validateClassification,
} from '../utils/requirementsClassifier.js'
import {
  REQUIREMENTS_SYSTEM_INSTRUCTION,
  buildAnswerResponseFormat,
  buildRequirementsPrompt,
  validateRequirementsAnswer,
} from '../utils/requirementsAnalysis.js'

// The checker only writes a tiny JSON object; the limit leaves room for the model's own reasoning first
export const CLASSIFIER_MAX_OUTPUT_TOKENS = 1500
export const CLASSIFIER_TIMEOUT_MS = 20_000
// Temperature 0: the same question should get the same decision
export const CLASSIFIER_TEMPERATURE = 0
// A low temperature keeps a financial explanation steady (same as the profile-based analysis)
export const REQUIREMENTS_TEMPERATURE = 0.3

// Thrown when the question is outside finance (decided by the checker, or by the answer step as a second line of defence)
export class OutOfScopeError extends Error {
  constructor() {
    super('The question is outside the supported scope.')
    this.name = 'OutOfScopeError'
    this.code = 'OUT_OF_SCOPE'
    this.httpStatus = 422
  }
}

let groq = defaultGroqService

// For tests only: swap in a Groq service built with a mocked fetch. Call with no argument to restore the real one.
export function setRequirementsGroqServiceForTests(service = defaultGroqService) {
  groq = service
}

// Step 1. Resolves to { accepted: false } or { accepted: true, financialQuestion, hasUnrelatedParts }.
// Throws GroqError (the AI service failed) or AnalysisError (its answer was unusable). In both cases the
// question is NOT accepted: the check fails closed.
export async function classifyQuestion(question, { signal } = {}) {
  const result = await groq.generateText(buildClassifierPrompt(question), {
    systemInstruction: CLASSIFIER_SYSTEM_INSTRUCTION,
    responseFormat: buildClassifierResponseFormat(),
    temperature: CLASSIFIER_TEMPERATURE,
    maxOutputTokens: CLASSIFIER_MAX_OUTPUT_TOKENS,
    timeoutMs: CLASSIFIER_TIMEOUT_MS,
    reasoningEffort: 'low',
    signal,
  })
  if (result.truncated) throw new AnalysisError('the relevance check was cut off by the output limit')
  return validateClassification(result.text)
}

// Step 2. profile: the saved InvestorProfile or null. investments: the user's investments (possibly none).
// Resolves to { generatedAt, question, answeredQuestion, partiallyAnswered, context, analysis }.
// Throws OutOfScopeError, GroqError or AnalysisError.
export async function generateRequirementsAnalysis({ question, financialQuestion, hasUnrelatedParts = false, profile, investments, signal, now = new Date() }) {
  const plainProfile = profile && typeof profile.toObject === 'function' ? profile.toObject() : profile
  const profileContext = plainProfile ? buildProfileContext(plainProfile, now) : null
  const metrics = calculatePortfolioMetrics(investments, now)
  const holdingsContext = buildHoldingsContext(investments, now)

  const result = await groq.generateText(
    buildRequirementsPrompt({ profileContext, metrics, holdingsContext, question, financialFocus: financialQuestion }),
    {
      systemInstruction: REQUIREMENTS_SYSTEM_INSTRUCTION,
      responseFormat: buildAnswerResponseFormat(),
      temperature: REQUIREMENTS_TEMPERATURE,
      signal,
    },
  )
  if (result.truncated) throw new AnalysisError('the answer was cut off by the output limit')

  const checked = validateRequirementsAnswer(result.text)
  if (checked.outOfScope) throw new OutOfScopeError()

  return {
    generatedAt: now.toISOString(),
    question,
    // Only when part of the question was left unanswered: what was answered
    answeredQuestion: hasUnrelatedParts ? financialQuestion : null,
    partiallyAnswered: Boolean(hasUnrelatedParts),
    context: { profileAvailable: profileContext !== null, investmentCount: metrics.count },
    analysis: checked.answer,
  }
}
