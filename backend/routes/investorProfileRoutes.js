import { Router } from 'express'
import { getInvestorProfile, saveInvestorProfile } from '../controllers/investorProfileController.js'
import { protect } from '../middleware/authMiddleware.js'

const router = Router()

// Both routes need a logged-in user
router.use(protect)

router.route('/').get(getInvestorProfile).put(saveInvestorProfile)

export default router
