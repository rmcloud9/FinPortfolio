// A fingerprint of everything the AI Portfolio Analysis is calculated from.
//
//   same inputs  -> same fingerprint -> the saved analysis is still valid
//   any change   -> new fingerprint  -> a new analysis is generated the next time the user asks
//
// Only the fields the analysis really reads are included (see buildProfileContext, buildHoldingsContext and
// calculatePortfolioMetrics). Everything else is left out ON PURPOSE, so that it can never invalidate a
// cache entry:
//   * database ids and the createdAt / updatedAt / __v bookkeeping fields
//   * an investment's name, quantity and notes (the prompt never receives them)
//   * the three raw risk answers (the analysis uses the score and tolerance the server calculated from them)
//   * the ORDER of the investments (they are sorted below)
//
// The order of keys is fixed by the literal objects below, so the same data always produces the same text.
import { createHash } from 'node:crypto'

// Raise this number if the prompt, the schema or the calculations ever change in a way that makes
// saved analyses out of date: every old entry then stops matching.
export const ANALYSIS_FINGERPRINT_VERSION = 1

// A calendar day as 'YYYY-MM-DD' (dates of birth and investment dates are stored as midnight UTC of the day)
function dayOf(value) {
  if (value === null || value === undefined) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10)
}

// A number as a number, anything else (missing, NaN, Infinity) as null: the same rule the prompt uses
const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

// The profile fields that reach the prompt (see buildProfileContext). `profile` may be a Mongoose document or a plain object.
export function fingerprintProfileFields(profile) {
  return {
    riskTolerance: profile.riskTolerance ?? null,
    riskScore: numberOrNull(profile.riskScore),
    investmentGoal: profile.investmentGoal ?? null,
    investmentHorizonYears: numberOrNull(profile.investmentHorizonYears),
    liquidityNeeds: profile.liquidityNeeds ?? null,
    investmentExperience: profile.investmentExperience ?? null,
    dateOfBirth: dayOf(profile.dateOfBirth),
    retirementAge: numberOrNull(profile.retirementAge),
    monthlyInvestmentCapacity: numberOrNull(profile.monthlyInvestmentCapacity),
  }
}

// The investment fields that reach the metrics and the prompt. The result is sorted, so reordering the
// investments changes nothing, while adding, removing or editing one does.
export function fingerprintInvestmentFields(investments) {
  return investments
    .map((item) => ({
      assetType: item.assetType ?? null,
      investedAmount: numberOrNull(item.investedAmount),
      currentValue: numberOrNull(item.currentValue),
      investmentDate: dayOf(item.investmentDate),
    }))
    .map((row) => JSON.stringify(row))
    .sort()
}

// Returns a 64-character hex string (SHA-256).
export function buildAnalysisFingerprint(profile, investments) {
  const canonical = JSON.stringify({
    version: ANALYSIS_FINGERPRINT_VERSION,
    profile: fingerprintProfileFields(profile),
    investments: fingerprintInvestmentFields(investments),
  })
  return createHash('sha256').update(canonical).digest('hex')
}
