import { Router } from 'express'
import { register, login, me, logout } from '../controllers/authController.js'
import { protect } from '../middleware/authMiddleware.js'
import { loginLimiter, registerLimiter } from '../middleware/rateLimiter.js'

const router = Router()

router.post('/register', registerLimiter, register)
router.post('/login', loginLimiter, login)
router.get('/me', protect, me)
router.post('/logout', logout)

export default router
