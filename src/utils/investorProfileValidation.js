// Browser-side checks for the investor profile form (the backend re-checks everything and
// is the only place that calculates the risk score).
import {
  INVESTMENT_GOALS,
  RISK_QUESTIONS,
  LIQUIDITY_OPTIONS,
  EXPERIENCE_OPTIONS,
  HORIZON_MIN_YEARS,
  HORIZON_MAX_YEARS,
  RETIREMENT_AGE_MIN,
  RETIREMENT_AGE_MAX,
  MAX_MONTHLY_CAPACITY,
} from './investorProfileOptions.js'
import { EARLIEST_BIRTH_DATE, calculateAge, isRealDate, latestBirthDate } from './age.js'

// Every value is kept as text, exactly as chosen or typed. '' means "not answered yet".
export const EMPTY_PROFILE_FORM = {
  investmentGoal: '',
  lossReaction: '',
  investingPriority: '',
  comfortableDecline: '',
  investmentHorizonYears: '',
  liquidityNeeds: '',
  investmentExperience: '',
  // optional: '' means "not provided"
  dateOfBirth: '',
  retirementAge: '',
  monthlyInvestmentCapacity: '',
}

// Turns a saved profile into form values.
// retakeRisk = true starts the three risk questions empty, so the user answers them again.
export function profileToForm(profile, { retakeRisk = false } = {}) {
  const answers = profile.riskAssessmentAnswers
  return {
    investmentGoal: profile.investmentGoal,
    lossReaction: retakeRisk ? '' : answers.lossReaction,
    investingPriority: retakeRisk ? '' : answers.investingPriority,
    comfortableDecline: retakeRisk ? '' : answers.comfortableDecline,
    investmentHorizonYears: String(profile.investmentHorizonYears),
    liquidityNeeds: profile.liquidityNeeds,
    investmentExperience: profile.investmentExperience,
    // Older profiles do not have these three (null), which simply shows empty fields
    dateOfBirth: profile.dateOfBirth ? profile.dateOfBirth.slice(0, 10) : '', // "1998-05-14T00:00:00.000Z" -> "1998-05-14"
    retirementAge: profile.retirementAge == null ? '' : String(profile.retirementAge),
    monthlyInvestmentCapacity: profile.monthlyInvestmentCapacity == null ? '' : String(profile.monthlyInvestmentCapacity),
  }
}

const isOneOf = (options, value) => options.some((option) => option.value === value)

const hasAtMostDecimals = (value, places) => {
  const factor = 10 ** places
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6
}

// Returns an object like { investmentGoal: 'Choose your main investment goal.' } (empty when valid)
// `now` is only a parameter so tests can fix the date.
export function validateProfileForm(form, now = new Date()) {
  const errors = {}

  if (!isOneOf(INVESTMENT_GOALS, form.investmentGoal)) errors.investmentGoal = 'Choose your main investment goal.'

  for (const question of RISK_QUESTIONS) {
    if (!isOneOf(question.options, form[question.id])) errors[question.id] = 'Choose one of the answers.'
  }

  const years = form.investmentHorizonYears.trim()
  if (years === '') {
    errors.investmentHorizonYears = 'Enter how many years you plan to invest.'
  } else if (!/^\d+$/.test(years) || Number(years) < HORIZON_MIN_YEARS || Number(years) > HORIZON_MAX_YEARS) {
    errors.investmentHorizonYears = `Enter a whole number of years from ${HORIZON_MIN_YEARS} to ${HORIZON_MAX_YEARS}.`
  }

  if (!isOneOf(LIQUIDITY_OPTIONS, form.liquidityNeeds)) errors.liquidityNeeds = 'Choose how easily you may need your money.'
  if (!isOneOf(EXPERIENCE_OPTIONS, form.investmentExperience)) errors.investmentExperience = 'Choose your investment experience.'

  // ---- Optional fields: blank is always fine
  const dateOfBirth = form.dateOfBirth.trim()
  let validBirthDate = '' // only a valid date of birth is used to check the retirement age
  if (dateOfBirth !== '') {
    if (!isRealDate(dateOfBirth)) errors.dateOfBirth = 'Enter a valid date of birth.'
    else if (dateOfBirth < EARLIEST_BIRTH_DATE) errors.dateOfBirth = 'Enter a date of birth from the year 1900 onwards.'
    else if (dateOfBirth > latestBirthDate(now)) errors.dateOfBirth = 'Date of birth must be a date in the past.'
    else validBirthDate = dateOfBirth
  }

  const retirementAge = form.retirementAge.trim()
  if (retirementAge !== '') {
    const years = Number(retirementAge)
    if (!/^\d+$/.test(retirementAge) || years < RETIREMENT_AGE_MIN || years > RETIREMENT_AGE_MAX) {
      errors.retirementAge = `Enter a whole number of years from ${RETIREMENT_AGE_MIN} to ${RETIREMENT_AGE_MAX}.`
    } else if (validBirthDate) {
      // Only compared when BOTH are given; with either one blank there is nothing to compare
      const age = calculateAge(validBirthDate, now)
      if (years <= age) errors.retirementAge = `Retirement age must be greater than your current age (${age}).`
    }
  }

  const capacity = form.monthlyInvestmentCapacity.trim()
  if (capacity !== '') {
    const amount = Number(capacity)
    if (!Number.isFinite(amount)) errors.monthlyInvestmentCapacity = 'Enter the monthly amount as a number.'
    else if (amount < 0) errors.monthlyInvestmentCapacity = 'Monthly investment capacity cannot be negative.'
    else if (amount > MAX_MONTHLY_CAPACITY) errors.monthlyInvestmentCapacity = 'Monthly investment capacity is too large.'
    else if (!hasAtMostDecimals(amount, 2)) errors.monthlyInvestmentCapacity = 'Use at most 2 decimal places.'
  }

  return errors
}

// Converts the form values into the JSON the API expects. Only choices are sent: no score, no category.
export function formToPayload(form) {
  return {
    investmentGoal: form.investmentGoal,
    riskAssessmentAnswers: {
      lossReaction: form.lossReaction,
      investingPriority: form.investingPriority,
      comfortableDecline: form.comfortableDecline,
    },
    investmentHorizonYears: Number(form.investmentHorizonYears),
    liquidityNeeds: form.liquidityNeeds,
    investmentExperience: form.investmentExperience,
    // Always sent. null tells the server "not provided / clear it", so deleting the text in the form
    // really removes the saved value.
    dateOfBirth: form.dateOfBirth.trim() === '' ? null : form.dateOfBirth.trim(),
    retirementAge: form.retirementAge.trim() === '' ? null : Number(form.retirementAge),
    monthlyInvestmentCapacity: form.monthlyInvestmentCapacity.trim() === '' ? null : Number(form.monthlyInvestmentCapacity),
  }
}
