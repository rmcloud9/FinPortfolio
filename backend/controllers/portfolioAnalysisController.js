import InvestorProfile from '../models/InvestorProfile.js'
import Investment from '../models/Investment.js'
import { generateProfileAnalysis } from '../services/profileAnalysisService.js'
import { findCachedAnalysis, saveAnalysisToCache } from '../services/analysisCacheService.js'
import { buildAnalysisFingerprint } from '../utils/analysisFingerprint.js'

// POST /api/portfolio-analysis/profile-based
//
// Two handlers run one after the other (routes/portfolioAnalysisRoutes.js), with the rate limiter between them:
//
//   protect -> loadAnalysisInputs -> analysisLimiter -> analyseProfileBased
//
//   1. loadAnalysisInputs   loads the user's profile and investments, calculates their fingerprint and, unless
//                           the user asked to regenerate, answers from the saved analysis when it still
//                           matches. A saved answer costs no AI call, so it never reaches the limiter.
//   2. analysisLimiter      counts only real AI generations (a cache miss or a forced regeneration).
//   3. analyseProfileBased  generates the analysis with the AI provider and saves it, but only after it
//                           was generated AND validated successfully.
//
// The user is identified ONLY by req.user (set by `protect` from the login cookie). No user id, profile or
// investment data is read from the request. Only that user's own profile and investments are loaded.
//
// Optional JSON body: { "regenerate": true } skips the saved analysis and always asks the AI again.
// With no body (or false) the saved analysis is used when it is still valid.
//
// The response body is the same in both cases. The header X-Analysis-Source says where it came from:
// "cache" (saved earlier) or "generated" (just created).
export const ANALYSIS_SOURCE_HEADER = 'X-Analysis-Source'

export async function loadAnalysisInputs(req, res, next) {
  // `regenerate` must be a real true or false. Anything else is a mistake worth reporting, not guessing at.
  const requested = req.body?.regenerate
  if (requested !== undefined && typeof requested !== 'boolean') {
    return res.status(400).json({ message: 'The "regenerate" option must be true or false.' })
  }
  const regenerate = requested === true

  // Cancel if the client genuinely disconnects. `res` emits 'close' both after a finished response and when
  // the connection drops, so only a close BEFORE the response was fully written counts as a disconnect.
  // The listener is added first, so a disconnect during the database queries is noticed too, and the
  // AI service then refuses to start the call.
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
  const fingerprint = buildAnalysisFingerprint(profile, investments)

  if (!regenerate) {
    const saved = await findCachedAnalysis(req.user._id, fingerprint)
    if (saved) {
      res.set(ANALYSIS_SOURCE_HEADER, 'cache')
      return res.json(saved.result)
    }
  }

  // Handed to the next handler. The generated analysis and its fingerprint come from this one
  // snapshot of the data, so the saved copy always matches what it was generated from.
  res.locals.analysisInputs = { profile, investments, fingerprint, signal: abort.signal }
  next()
}

export async function analyseProfileBased(req, res) {
  const { profile, investments, fingerprint, signal } = res.locals.analysisInputs

  // If this throws (provider error, invalid answer, cut-off answer), nothing below runs: the previously saved
  // analysis is left untouched and the error goes to the central error handler as before.
  const result = await generateProfileAnalysis({ profile, investments, signal })

  await saveAnalysisToCache(req.user._id, fingerprint, result)
  res.set(ANALYSIS_SOURCE_HEADER, 'generated')
  res.json(result)
}
