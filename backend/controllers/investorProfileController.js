import InvestorProfile from '../models/InvestorProfile.js'
import { validateInvestorProfileInput } from '../utils/validators.js'
import { calculateRiskAssessment } from '../utils/riskAssessment.js'

// Every query uses `user: req.user._id`. req.user was loaded by the `protect` middleware from the login
// cookie, so a user can only ever read or change their OWN profile. There is no :id in these URLs and
// no user id is read from the request.

// GET /api/investor-profile
// Returns { profile: {...} }, or { profile: null } while the user has not created one yet.
// (A missing profile is a normal situation for a new user, not an error, so it is a 200 and not a 404.)
export async function getInvestorProfile(req, res) {
  const profile = await InvestorProfile.findOne({ user: req.user._id })
  res.json({ profile })
}

// PUT /api/investor-profile   creates the profile the first time and replaces its answers afterwards.
// The optional fields (date of birth, retirement age, monthly capacity) are only changed when they are
// present in the request: omitted = keep what is saved, null = clear it.
export async function saveInvestorProfile(req, res) {
  const filter = { user: req.user._id }
  // The saved profile (if any) lets the validator check a retirement age against a saved date of birth
  const existing = await InvestorProfile.findOne(filter)

  const { errors, values, unset } = validateInvestorProfileInput(req.body, { existing })
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  // The score and category come from the answers, calculated here on the server
  const { score, tolerance } = calculateRiskAssessment(values.riskAssessmentAnswers)
  const update = { $set: { ...values, riskScore: score, riskTolerance: tolerance } }
  if (unset.length > 0) update.$unset = Object.fromEntries(unset.map((field) => [field, '']))

  const profile = await upsertProfile(filter, update)

  res.status(existing ? 200 : 201).json({ profile })
}

// "Update it, or create it if it does not exist". If two requests create the profile at exactly the same
// moment, the unique index on `user` makes one of them fail with a duplicate-key error (code 11000).
// Trying once more turns that second request into a normal update, so there is never a duplicate.
async function upsertProfile(filter, update, mayRetry = true) {
  try {
    return await InvestorProfile.findOneAndUpdate(
      filter,
      update,
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    )
  } catch (error) {
    if (error.code === 11000 && mayRetry) return upsertProfile(filter, update, false)
    throw error
  }
}
