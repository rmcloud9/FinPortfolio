// Browser-side checks for the investor profile form (the backend re-checks everything and
// is the only place that calculates the risk score).
import {
  INVESTMENT_GOALS,
  RISK_QUESTIONS,
  LIQUIDITY_OPTIONS,
  EXPERIENCE_OPTIONS,
  HORIZON_MIN_YEARS,
  HORIZON_MAX_YEARS,
} from './investorProfileOptions.js'

// Every value is kept as text, exactly as chosen or typed. '' means "not answered yet".
export const EMPTY_PROFILE_FORM = {
  investmentGoal: '',
  lossReaction: '',
  investingPriority: '',
  comfortableDecline: '',
  investmentHorizonYears: '',
  liquidityNeeds: '',
  investmentExperience: '',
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
  }
}

const isOneOf = (options, value) => options.some((option) => option.value === value)

// Returns an object like { investmentGoal: 'Choose your main investment goal.' } (empty when valid)
export function validateProfileForm(form) {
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
  }
}
