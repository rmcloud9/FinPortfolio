import { Router } from 'express'
import { loadAnalysisInputs, analyseProfileBased } from '../controllers/portfolioAnalysisController.js'
import { protect } from '../middleware/authMiddleware.js'
import { analysisLimiter } from '../middleware/rateLimiter.js'

const router = Router()

// Every analysis route needs a logged-in user (so the limiter below can count per user)
router.use(protect)

// POST because it may generate something new (and cost an AI call), it is not a plain lookup.
//   1. loadAnalysisInputs: answers from the saved analysis when nothing changed (no AI call, so no quota used)
//   2. analysisLimiter:    only requests that really need the AI get here, and only they are counted
//   3. analyseProfileBased: generates and saves
router.post('/profile-based', loadAnalysisInputs, analysisLimiter, analyseProfileBased)

export default router
