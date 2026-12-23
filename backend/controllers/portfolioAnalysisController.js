import InvestorProfile from '../models/InvestorProfile.js'
import Investment from '../models/Investment.js'
import { generateProfileAnalysis } from '../services/profileAnalysisService.js'

// POST /api/portfolio-analysis/profile-based
// The user is identified ONLY by req.user (set by `protect` from the login cookie). No user id, profile or
// investment data is read from the request. Only that user's own profile and investments are loaded.
// Nothing is saved: every call generates a fresh analysis.
export async function analyseProfileBased(req, res) {
  // Cancel if the client genuinely disconnects. `res` emits 'close' both after a finished response and when
  // the connection drops, so only a close BEFORE the response was fully written counts as a disconnect.
  // The listener is added first, so a disconnect during the database queries is noticed too, and the
  // Gemini service then refuses to start the call.
  const abort = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) abort.abort()
  })

  const profile = await InvestorProfile.findOne({ user: req.user._id })
  if (!profile) {
    return res.status(409).json({
      code: 'PROFILE_REQUIRED',
      message: 'Complete your Investor Profile first. The analysis is based on it.',
    })
  }

  const investments = await Investment.find({ user: req.user._id }).sort({ investmentDate: -1 }).lean()

  const result = await generateProfileAnalysis({ profile, investments, signal: abort.signal })
  res.json(result)
}
