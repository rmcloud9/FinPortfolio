import { Router } from 'express'
import { loadAnalysisInputs, analyseProfileBased } from '../controllers/portfolioAnalysisController.js'
import { protect } from '../middleware/authMiddleware.js'
import { analysisLimiter, requirementsCheckLimiter, requirementsGenerationLimiter } from '../middleware/rateLimiter.js'
import { validateQuestion, checkRelevance, answerQuestion } from '../controllers/requirementsAnalysisController.js'

const router = Router()

// Every analysis route needs a logged-in user (so the limiter below can count per user)
router.use(protect)

// POST because it may generate something new (and cost an AI call), it is not a plain lookup.
//   1. loadAnalysisInputs: answers from the saved analysis when nothing changed (no AI call, so no quota used)
//   2. analysisLimiter:    only requests that really need the AI get here, and only they are counted
//   3. analyseProfileBased: generates and saves
router.post('/profile-based', loadAnalysisInputs, analysisLimiter, analyseProfileBased)

// "Based on Your Requirements": one free-text financial question -> one answer. Nothing is saved or cached, and it
// never touches the saved profile-based analysis.
//   1. validateQuestion:       cheap checks, no AI call
//   2. requirementsCheckLimiter: counts every question that reaches the relevance check (rejected ones too)
//   3. checkRelevance:         a small separate request: is this about finance? Unrelated -> 422, nothing more is generated
//   4. requirementsGenerationLimiter: counts only the questions that go on to a full answer
//   5. answerQuestion:         loads this user's data and generates the answer
router.post('/requirements-based', validateQuestion, requirementsCheckLimiter, checkRelevance, requirementsGenerationLimiter, answerQuestion)

export default router
