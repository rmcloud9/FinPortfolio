import InvestorProfile from '../models/InvestorProfile.js'
import Investment from '../models/Investment.js'
import { normalizeQuestion, OUT_OF_SCOPE_MESSAGE } from '../utils/requirementsQuestion.js'
import { classifyQuestion, generateRequirementsAnalysis, OutOfScopeError } from '../services/requirementsAnalysisService.js'

// POST /api/portfolio-analysis/requirements-based        body: { "question": "..." }
//
// Four handlers run one after the other (routes/portfolioAnalysisRoutes.js), with a rate limiter before each AI step:
//
//   protect -> validateQuestion -> checkLimiter -> checkRelevance -> generationLimiter -> answerQuestion
//
//   1. validateQuestion   cheap checks (a text, not empty, not too long). No AI call, no quota used.
//   2. checkLimiter       counts EVERY question that reaches the relevance check, so sending unrelated or
//                         rejected questions again and again cannot get around the limits.
//   3. checkRelevance     a small separate request that decides whether the question is about finance. An
//                         unrelated question is answered here with a fixed message and nothing more is generated.
//   4. generationLimiter  counts only the questions that go on to a full answer (the expensive step).
//   5. answerQuestion     loads the user's profile and investments and generates the answer.
//
// The user is identified ONLY by req.user (set by `protect` from the login cookie). A user id sent in the body is
// ignored. Nothing is saved and nothing is changed: the saved profile-based analysis, the profile and the
// investments are untouched.
export const OUT_OF_SCOPE_CODE = 'OUT_OF_SCOPE'

function outOfScope(res) {
  return res.status(422).json({ code: OUT_OF_SCOPE_CODE, message: OUT_OF_SCOPE_MESSAGE })
}

export function validateQuestion(req, res, next) {
  const checked = normalizeQuestion(req.body?.question)
  if (!checked.ok) return res.status(400).json({ code: 'INVALID_QUESTION', message: checked.message })
  res.locals.requirements = { question: checked.question }
  next()
}

export async function checkRelevance(req, res, next) {
  // Cancel if the client really disconnects (a close BEFORE the response was written), as in the profile-based analysis
  const abort = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) abort.abort()
  })

  // If this throws (the AI service failed, or its answer was unusable) the question is NOT accepted and the central
  // error handler answers. The check fails closed.
  const decision = await classifyQuestion(res.locals.requirements.question, { signal: abort.signal })
  if (!decision.accepted) return outOfScope(res)

  res.locals.requirements = {
    ...res.locals.requirements,
    financialQuestion: decision.financialQuestion,
    hasUnrelatedParts: decision.hasUnrelatedParts,
    signal: abort.signal,
  }
  next()
}

export async function answerQuestion(req, res) {
  const { question, financialQuestion, hasUnrelatedParts, signal } = res.locals.requirements

  // Only this user's own data, found through the login cookie. A missing profile is fine: general questions
  // can still be answered, and the answer says what personal information is missing.
  const [profile, investments] = await Promise.all([
    InvestorProfile.findOne({ user: req.user._id }),
    Investment.find({ user: req.user._id }).sort({ investmentDate: -1 }).lean(),
  ])

  try {
    const result = await generateRequirementsAnalysis({ question, financialQuestion, hasUnrelatedParts, profile, investments, signal })
    res.json(result)
  } catch (error) {
    // The answer step can also decide the question is not financial: the same fixed message, nothing else shown
    if (error instanceof OutOfScopeError) return outOfScope(res)
    throw error
  }
}
