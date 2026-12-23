import { Router } from 'express'
import { analyseProfileBased } from '../controllers/portfolioAnalysisController.js'
import { protect } from '../middleware/authMiddleware.js'
import { analysisLimiter } from '../middleware/rateLimiter.js'

const router = Router()

// Every analysis route needs a logged-in user (so the limiter below can count per user)
router.use(protect)

// POST because it generates something new (and costs an AI call), it is not a plain lookup
router.post('/profile-based', analysisLimiter, analyseProfileBased)

export default router
