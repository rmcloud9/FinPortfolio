// The risk self-assessment: three questions, each answer worth a number of points.
//
// IMPORTANT: this table is the single source of truth for scoring. The browser only sends WHICH
// answer was chosen (for example "stay_invested"); the points and the final classification are always
// worked out here, so nobody can award themselves a different score by editing the request.
//
// The answer keys below must match the ones in src/utils/investorProfileOptions.js (frontend).

export const RISK_QUESTIONS = {
  // "If your investments temporarily lost 15% of their value, what would you most likely do?"
  lossReaction: { sell_all: 0, reduce_some: 1, stay_invested: 2, invest_more: 3 },
  // "What matters most to you when investing?"
  investingPriority: { protect_capital: 0, balance: 1, long_term_growth: 2 },
  // "What temporary decline in your portfolio could you comfortably tolerate?"
  comfortableDecline: { under_5: 0, '5_to_10': 1, '10_to_20': 2, over_20: 3 },
}

export const RISK_TOLERANCES = ['Conservative', 'Moderate', 'Aggressive']

// The highest possible score: 3 + 2 + 3
export const MAX_RISK_SCORE = Object.values(RISK_QUESTIONS).reduce(
  (sum, answers) => sum + Math.max(...Object.values(answers)),
  0
)

// 0-2 Conservative (low risk), 3-5 Moderate (medium risk), 6-8 Aggressive (high risk)
export function classifyRiskScore(score) {
  if (score <= 2) return 'Conservative'
  if (score <= 5) return 'Moderate'
  return 'Aggressive'
}

// Is this a real answer to this question? Object.hasOwn stops tricks such as "__proto__" or "constructor".
export function isValidAnswer(questionId, answer) {
  return typeof answer === 'string' && Object.hasOwn(RISK_QUESTIONS[questionId], answer)
}

// answers: { lossReaction, investingPriority, comfortableDecline } with valid answer keys.
// Returns { score, tolerance }.
export function calculateRiskAssessment(answers) {
  const score = Object.keys(RISK_QUESTIONS).reduce(
    (sum, questionId) => sum + RISK_QUESTIONS[questionId][answers[questionId]],
    0
  )
  return { score, tolerance: classifyRiskScore(score) }
}
