import Investment from '../models/Investment.js'
import { validateInvestmentInput } from '../utils/validators.js'

// Safety cap so one account cannot fill the database
const MAX_INVESTMENTS_PER_USER = 500

// IMPORTANT: every query below includes `user: req.user._id`.
// req.user was loaded by the `protect` middleware from the login cookie, so it can never be
// chosen by the client. That single condition is what stops users from seeing or changing
// each other's investments. Asking for someone else's id simply finds nothing (404).
const ownedBy = (req) => ({ user: req.user._id })

// GET /api/investments
export async function getInvestments(req, res) {
  const investments = await Investment.find(ownedBy(req))
    .sort({ investmentDate: -1, createdAt: -1 })
    .limit(MAX_INVESTMENTS_PER_USER)

  res.json({ investments })
}

// POST /api/investments
export async function createInvestment(req, res) {
  const { errors, values } = validateInvestmentInput(req.body)
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  const count = await Investment.countDocuments(ownedBy(req))
  if (count >= MAX_INVESTMENTS_PER_USER) {
    return res.status(400).json({ message: `You can store up to ${MAX_INVESTMENTS_PER_USER} investments.` })
  }

  // Drop optional fields that were sent empty (null), then attach the owner from the session
  const fields = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null))
  const investment = await Investment.create({ ...fields, user: req.user._id })

  res.status(201).json({ investment })
}

// GET /api/investments/:id
export async function getInvestment(req, res) {
  const investment = await Investment.findOne({ _id: req.params.id, ...ownedBy(req) })
  if (!investment) return res.status(404).json({ message: 'Investment not found.' })

  res.json({ investment })
}

// PATCH /api/investments/:id   (send only the fields you want to change)
export async function updateInvestment(req, res) {
  const { errors, values } = validateInvestmentInput(req.body, { partial: true })
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ message: 'Please correct the highlighted fields.', errors })
  }

  // null means "clear this optional field", so it goes into $unset instead of $set
  const $set = {}
  const $unset = {}
  for (const [field, value] of Object.entries(values)) {
    if (value === null) $unset[field] = 1
    else $set[field] = value
  }

  if (Object.keys($set).length === 0 && Object.keys($unset).length === 0) {
    return res.status(400).json({ message: 'Send at least one valid field to update.' })
  }

  const update = {}
  if (Object.keys($set).length > 0) update.$set = $set
  if (Object.keys($unset).length > 0) update.$unset = $unset

  const investment = await Investment.findOneAndUpdate(
    { _id: req.params.id, ...ownedBy(req) },
    update,
    { returnDocument: 'after', runValidators: true }
  )
  if (!investment) return res.status(404).json({ message: 'Investment not found.' })

  res.json({ investment })
}

// DELETE /api/investments/:id
export async function deleteInvestment(req, res) {
  const investment = await Investment.findOneAndDelete({ _id: req.params.id, ...ownedBy(req) })
  if (!investment) return res.status(404).json({ message: 'Investment not found.' })

  res.json({ message: 'Investment deleted.', id: req.params.id })
}
