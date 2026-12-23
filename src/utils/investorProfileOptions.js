// Everything the investor profile form needs to show: the choices, their wording and their explanations.
//
// The `value` of every option must match what the backend accepts:
//   backend/models/InvestorProfile.js (goals, liquidity, experience) and
//   backend/utils/riskAssessment.js (the risk answers).
// Points are NOT stored here on purpose: the score is always calculated by the backend.

export const INVESTMENT_GOALS = [
  { value: 'Wealth Creation', title: 'Wealth Creation', description: 'Grow my money over many years.' },
  { value: 'Capital Preservation', title: 'Capital Preservation', description: 'Keep my money safe, even if it grows slowly.' },
  { value: 'Regular Income', title: 'Regular Income', description: 'Receive money regularly, for example interest or rent.' },
  { value: 'Retirement Planning', title: 'Retirement Planning', description: 'Build savings for life after work.' },
  { value: 'Saving for a Major Purchase', title: 'Saving for a Major Purchase', description: 'Save for something specific, like a home or a wedding.' },
]

export const RISK_QUESTIONS = [
  {
    id: 'lossReaction',
    question: 'If your investments temporarily lost 15% of their value, what would you most likely do?',
    options: [
      { value: 'sell_all', title: 'Sell all investments' },
      { value: 'reduce_some', title: 'Reduce some investments' },
      { value: 'stay_invested', title: 'Stay invested' },
      { value: 'invest_more', title: 'Consider investing more' },
    ],
  },
  {
    id: 'investingPriority',
    question: 'What matters most to you when investing?',
    options: [
      { value: 'protect_capital', title: 'Protecting my invested capital' },
      { value: 'balance', title: 'Balancing stability and growth' },
      { value: 'long_term_growth', title: 'Pursuing long-term growth while accepting fluctuations' },
    ],
  },
  {
    id: 'comfortableDecline',
    question: 'What temporary decline in your portfolio could you comfortably tolerate?',
    options: [
      { value: 'under_5', title: 'Less than 5%' },
      { value: '5_to_10', title: '5–10%' },
      { value: '10_to_20', title: '10–20%' },
      { value: 'over_20', title: 'More than 20%' },
    ],
  },
]

export const HORIZON_MIN_YEARS = 1
export const HORIZON_MAX_YEARS = 50

// The optional "about you" fields (same limits as the backend)
export const RETIREMENT_AGE_MIN = 1
export const RETIREMENT_AGE_MAX = 100
export const MAX_MONTHLY_CAPACITY = 1_000_000_000_000

export const LIQUIDITY_OPTIONS = [
  { value: 'High', title: 'High', description: 'I may need access to my money relatively soon.' },
  { value: 'Medium', title: 'Medium', description: 'I may need some access, but can keep part invested.' },
  { value: 'Low', title: 'Low', description: 'I can leave most of my money invested for longer periods.' },
]

export const EXPERIENCE_OPTIONS = [
  { value: 'Beginner', title: 'Beginner', description: 'I am new to investing or have only a little experience.' },
  { value: 'Intermediate', title: 'Intermediate', description: 'I have invested before and understand the basics of different investments.' },
  { value: 'Experienced', title: 'Experienced', description: 'I have invested for years and am comfortable with many kinds of investments.' },
]

// Shown only; the real maximum is enforced by the backend (3 + 2 + 3)
export const MAX_RISK_SCORE = 8

export const RISK_TOLERANCE_INFO = {
  Conservative: {
    label: 'Conservative (Low Risk)',
    description: 'You prefer to protect your money and are less comfortable with ups and downs.',
  },
  Moderate: {
    label: 'Moderate (Medium Risk)',
    description: 'You are looking for a balance between stability and growth.',
  },
  Aggressive: {
    label: 'Aggressive (High Risk)',
    description: 'You are comfortable with larger ups and downs in the hope of higher long-term growth.',
  },
}

export const RISK_DISCLAIMER =
  'This is a basic educational self-assessment. It is not a professional or regulated financial suitability assessment, and it does not guarantee that any investment is suitable for you.'

export const riskToleranceLabel = (tolerance) => RISK_TOLERANCE_INFO[tolerance]?.label ?? tolerance

export const yearsLabel = (years) => `${years} year${years === 1 ? '' : 's'}`

// The wording of the answer a user picked for a question (used when showing their answers back to them)
export function answerTitle(questionId, value) {
  const question = RISK_QUESTIONS.find((item) => item.id === questionId)
  return question?.options.find((option) => option.value === value)?.title ?? value
}

export const optionDescription = (options, value) => options.find((option) => option.value === value)?.description ?? ''
