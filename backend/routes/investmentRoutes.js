import { Router } from 'express'
import mongoose from 'mongoose'
import {
  getInvestments,
  createInvestment,
  getInvestment,
  updateInvestment,
  deleteInvestment,
} from '../controllers/investmentController.js'
import { protect } from '../middleware/authMiddleware.js'

const router = Router()

// Every investment route requires a logged-in user
router.use(protect)

// Runs for any route containing ":id": rejects malformed ids before they reach the database
router.param('id', (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: 'Invalid investment ID.' })
  }
  next()
})

router.route('/').get(getInvestments).post(createInvestment)
router.route('/:id').get(getInvestment).patch(updateInvestment).delete(deleteInvestment)

export default router
